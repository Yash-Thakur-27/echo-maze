// Level design: 27 levels in 3 zones of 9. Difficulty rises every level.
var TOTAL_LEVELS = 27;
var ZONES = [
  { name: 'The Caves',     wall: '95,227,255'  },
  { name: 'The Catacombs', wall: '182,156,255' },
  { name: 'The Deep',      wall: '120,255,190' }
];
function levelConfig(n) {
  var z = Math.floor((n - 1) / 9);
  return {
    n: n, zone: z, name: ZONES[z].name,
    size: Math.min(9 + Math.floor(n * 0.55), 23),        // bigger mazes
    foes: 1 + Math.floor((n - 1) / 4),                    // 1 to 7 monsters
    shards: n < 4 ? 0 : Math.min(1 + Math.floor((n - 4) / 5), 5), // keys to collect
    stalkers: n >= 10,                                    // monsters that sniff you out
    hearing: Math.min(10 + Math.floor(n / 2), 23),        // how far pings are heard
    range: Math.max(14, 30 - Math.floor(n * 0.6)),        // how far your ping reaches along corridors (30 down to 14)
    preview: n <= 9 ? 3 : (n <= 18 ? 2 : 1.2),            // seconds the whole maze flashes at level start (you cannot move meanwhile)
    maxPings: n < 13 ? Infinity : Math.max(10, 25 - (n - 13)), // limited pings later
    wander: 1.2 + n * 0.02,
    chase: 2.8 + n * 0.05,                                // always below your speed (4.6)
    loops: Math.max(0.04, 0.14 - n * 0.004),              // fewer shortcuts later
    hints: z === 0                                        // exit and shards faintly visible in zone 1
  };
}