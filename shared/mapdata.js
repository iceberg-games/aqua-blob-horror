// Map data in three.js coords (x, y=up, z). Source: models/aquamansion layout (blender x,y,z -> x,z,-y).
// Move hooks/pumps/gates/spawns by editing the numbers here.
export const HOOK_SPOTS = [
 {
  "name": "HookSpot_01",
  "room": "Lobby",
  "x": 18,
  "y": 0,
  "z": -25,
  "face": 0
 },
 {
  "name": "HookSpot_02",
  "room": "Kelp",
  "x": -119,
  "y": 0,
  "z": -23,
  "face": 3.142
 },
 {
  "name": "HookSpot_03",
  "room": "Kelp",
  "x": -145,
  "y": 0,
  "z": 37,
  "face": 2.094
 },
 {
  "name": "HookSpot_04",
  "room": "Filtration",
  "x": -142,
  "y": 0,
  "z": 105,
  "face": 1.571
 },
 {
  "name": "HookSpot_05",
  "room": "SouthHall",
  "x": -69,
  "y": 0,
  "z": 98,
  "face": 3.142
 },
 {
  "name": "HookSpot_06",
  "room": "SouthHall",
  "x": 56,
  "y": 0,
  "z": 98,
  "face": 3.142
 },
 {
  "name": "HookSpot_07",
  "room": "Kitchen",
  "x": 100,
  "y": 0,
  "z": 118,
  "face": 2.88
 },
 {
  "name": "HookSpot_08",
  "room": "Lounge",
  "x": 124,
  "y": 0,
  "z": 5,
  "face": -2.356
 },
 {
  "name": "HookSpot_09",
  "room": "StairHall",
  "x": 144,
  "y": 0,
  "z": -67,
  "face": -1.047
 },
 {
  "name": "HookSpot_10",
  "room": "Gallery",
  "x": -23,
  "y": 0,
  "z": -66,
  "face": -1.571
 },
 {
  "name": "HookSpot_11",
  "room": "NorthHall",
  "x": -52,
  "y": 0,
  "z": -107,
  "face": -0.524
 },
 {
  "name": "HookSpot_12",
  "room": "NorthHall",
  "x": 60,
  "y": 0,
  "z": -107,
  "face": -0.524
 },
 {
  "name": "HookSpot_13",
  "room": "BedHall",
  "x": 145,
  "y": 23,
  "z": -11,
  "face": -1.571
 },
 {
  "name": "HookSpot_14",
  "room": "Bed1",
  "x": 91,
  "y": 23,
  "z": -32,
  "face": 1.571
 },
 {
  "name": "HookSpot_15",
  "room": "Bed3",
  "x": 92,
  "y": 23,
  "z": 18,
  "face": 2.618
 },
 {
  "name": "HookSpot_16",
  "room": "LobbyBalcony",
  "x": 34,
  "y": 23,
  "z": 7,
  "face": 1.571
 }
];
export const OBJECTIVE_SPOTS = [{"name":"ObjectiveSpot_01","x":-34,"y":0,"z":-12},{"name":"ObjectiveSpot_02","x":-114,"y":0,"z":38},{"name":"ObjectiveSpot_03","x":-118,"y":0,"z":110},{"name":"ObjectiveSpot_04","x":138,"y":0,"z":110},{"name":"ObjectiveSpot_05","x":136,"y":23,"z":-30}];
export const SURVIVOR_SPAWNS = [{"name":"SurvivorSpawn_01","x":-6,"y":0,"z":30},{"name":"SurvivorSpawn_02","x":6,"y":0,"z":30},{"name":"SurvivorSpawn_03","x":100,"y":0,"z":8},{"name":"SurvivorSpawn_04","x":120,"y":0,"z":18}];
export const KILLER_SPAWNS = [{"name":"KillerSpawn","x":-125,"y":0,"z":96}];
// Exit gates: glossy portal arches at both ends of the North Window Hall. side = which way the lever sits (+1 = +x).
export const EXIT_GATES = [{name:"ExitGate_West",x:-136.5,y:0,z:-107,side:1},{name:"ExitGate_East",x:126.5,y:0,z:-107,side:-1}];
// Intermission lobby: a floating glossy island far outside the mansion.
export const LOBBY = {x:0,y:0,z:420,radius:38};
export const MAP_BOUNDS = {minX:-170,maxX:170,minZ:-140,maxZ:150,minY:-5,maxY:60};
