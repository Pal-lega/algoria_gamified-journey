/**
 * Algoria Game API
 * MongoDB is the source of truth; localStorage is a bounded, password-free profile cache.
 */

const STORAGE_KEY_USERS = 'algoria_users_v1';
const STORAGE_KEY_CURRENT_SESSION = 'algoria_session_v1';
const STORAGE_KEY_AUTH_SESSION = 'algoria_auth_session_v1';

// Default characters with unique perks
export const CHARACTERS = [
  {
    id: 'bit_byte',
    name: 'Logic',
    subtitle: 'Solve with logic',
    title: 'The Logic Sentinel',
    color: '#06b6d4',
    secondaryColor: '#3b82f6',
    perk: 'Start with an extra heart',
    perkDescription: 'Starts every level with 4 hearts instead of 3.',
    bonusHearts: 1,
    coinMultiplier: 1,
    hintCooldownReduction: 0,
    speedMultiplier: 1.0,
    xpMultiplier: 1.0,
    avatarSvg: 'bit_byte',
    image: '/assets/heroes/hero_logic.jpg'
  },
  {
    id: 'algo_fox',
    name: 'Speed',
    subtitle: 'Think faster',
    title: 'The Swift Heuristic',
    color: '#f97316',
    secondaryColor: '#eab308',
    perk: 'Coins are worth double',
    perkDescription: 'Every collected algorithm crystal awards 2x coins.',
    bonusHearts: 0,
    coinMultiplier: 2,
    hintCooldownReduction: 0,
    speedMultiplier: 1.0,
    xpMultiplier: 1.0,
    avatarSvg: 'algo_fox',
    image: '/assets/heroes/hero_speed.jpg'
  },
  {
    id: 'pixel_knight',
    name: 'Strategy',
    subtitle: 'Plan smarter',
    title: 'The Immutable Guard',
    color: '#10b981',
    secondaryColor: '#059669',
    perk: 'Slightly faster run speed',
    perkDescription: 'Runs 20% faster through sectors to beat speed milestones.',
    bonusHearts: 0,
    coinMultiplier: 1,
    hintCooldownReduction: 0,
    speedMultiplier: 1.2,
    xpMultiplier: 1.0,
    avatarSvg: 'pixel_knight',
    image: '/assets/heroes/hero_strategy.jpg'
  },
  {
    id: 'cyber_nova',
    name: 'Nova',
    subtitle: 'Your AI Guide',
    title: 'The Quantum Spark',
    color: '#a855f7',
    secondaryColor: '#ec4899',
    perk: 'Hint cooldown reduced by 50%',
    perkDescription: 'Recharges Nova’s contextual hints in 10s instead of 20s.',
    bonusHearts: 0,
    coinMultiplier: 1,
    hintCooldownReduction: 0.5,
    speedMultiplier: 1.0,
    xpMultiplier: 1.0,
    avatarSvg: 'cyber_nova',
    image: '/assets/heroes/hero_nova.jpg'
  }
];

// Daily streak reward schedule in Algoria Dust
export const STREAK_DUST_REWARDS = [50, 75, 100, 140, 180, 240, 350];

export function getDustRewardForStreak(streakDay = 1) {
  const safeDay = Math.max(1, streakDay);
  const dayIndex = safeDay - 1;
  if (dayIndex < STREAK_DUST_REWARDS.length) {
    return STREAK_DUST_REWARDS[dayIndex];
  }
  // Day 7+ keeps 350 dust + 25 bonus per additional day (capped at 500)
  return Math.min(500, 350 + (safeDay - 7) * 25);
}

// Default initial state for a new player
const createDefaultProgress = (characterId = 'bit_byte') => ({
  characterId,
  xp: 0,
  coins: 0,
  algoriaDust: 50, // Initial welcome grant of Algoria Dust
  hearts: 3,
  streak: 1,
  lastLoginDate: new Date().toISOString().split('T')[0],
  lastStreakClaimDate: '', // Empty on new account so player can claim Day 1 reward
  completedLevels: {}, // e.g. { 'loop_forest_1': { stars: 3, highscore: 500, completedAt: '...' } }
  unlockedWorlds: ['loop_forest'], // 'loop_forest', 'stack_volcano', etc.
  badges: [], // e.g. ['loop_master']
  settings: {
    soundMuted: false,
    soundVolume: 0.7,
  }
});

// Helper to access user records (sanitizes and purges all fake/mock users)
function getAllUsers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USERS);
    const users = raw ? JSON.parse(raw) : {};

    const cleanUsers = {};
    for (const [key, val] of Object.entries(users)) {
      if (key === 'pallavi' || !key.match(/^player_|^guest_|^test_|^fake_/i)) {
        const { password, ...cachedUser } = val;
        cleanUsers[key] = cachedUser;
      }
    }

    if (
      raw &&
      (JSON.stringify(cleanUsers) !== raw || Object.keys(cleanUsers).length > 10)
    ) {
      saveAllUsers(cleanUsers);
    }

    return cleanUsers;
  } catch (e) {
    console.error('Failed to parse cached user profiles; clearing only the invalid cache.', e);
    localStorage.removeItem(STORAGE_KEY_USERS);
    return {};
  }
}

function saveAllUsers(users) {
  try {
    const activeUsername = localStorage.getItem(STORAGE_KEY_CURRENT_SESSION);
    const otherUsers = Object.entries(users).filter(([username]) => username !== activeUsername);
    const hasActiveUser = Boolean(activeUsername && users[activeUsername]);
    const cachedEntries = otherUsers.slice(hasActiveUser ? -9 : -10);
    if (activeUsername && users[activeUsername]) {
      cachedEntries.push([activeUsername, users[activeUsername]]);
    }
    const safeUsers = Object.fromEntries(
      cachedEntries.map(([username, user]) => {
          const { password, ...profile } = user;
          return [username, profile];
      })
    );
    localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(safeUsers));
  } catch (e) {
    console.error('Failed to save users to localStorage', e);
  }
}

async function requestApi(url, options = {}) {
  try {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}.`);
    }
    if (data.dbConnected === false && !data.fallbackMode && !data.isFallback) {
      throw new Error(data.error || 'MongoDB is unavailable. This change was not saved.');
    }
    return data;
  } catch (err) {
    if (err.message === 'Failed to fetch' || err.name === 'TypeError') {
      throw new Error('Backend server is not running on http://localhost:3000. Start it by running "npm run dev" or clicking run.bat.');
    }
    throw err;
  }
}

function cacheUser(user) {
  if (!user?.username) return;
  const users = getAllUsers();
  users[user.username] = {
    username: user.username,
    createdAt: user.createdAt,
    progress: user.progress
  };
  saveAllUsers(users);
}

/**
 * Get active logged-in user profile & progress
 * In Django: GET /api/auth/me/
 */
export async function getCurrentUser() {
  const username = localStorage.getItem(STORAGE_KEY_CURRENT_SESSION);
  if (!username || localStorage.getItem(STORAGE_KEY_AUTH_SESSION) !== username) {
    getAllUsers();
    return null;
  }

  getAllUsers();
  const data = await requestApi(`/api/users/${encodeURIComponent(username)}`);
  cacheUser(data);
  return data;
}

/**
 * Check MongoDB Atlas database status via backend
 */
export async function getDbStatus() {
  try {
    const res = await fetch('/api/db/status');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    return {
      connected: false,
      status: 'offline',
      message: 'Backend server API not reachable or running in offline mode.',
      cluster: 'cluster0.lpoe18o.mongodb.net',
      database: 'algoria'
    };
  }
}

/**
 * Trigger immediate database reconnect to MongoDB Atlas
 */
export async function reconnectDb() {
  try {
    const res = await fetch('/api/db/reconnect', { method: 'POST' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    return {
      connected: false,
      status: 'offline',
      message: 'Backend server API not reachable or running in offline mode.',
      cluster: 'cluster0.lpoe18o.mongodb.net',
      database: 'algoria'
    };
  }
}

/**
 * Claim consecutive daily streak reward in Algoria Dust
 */
export async function claimDailyStreakReward(username) {
  const data = await requestApi('/api/streak/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username })
  });
  cacheUser(data.user);
  return data;
}

/**
 * Login user (MongoDB Atlas backed with localStorage cache)
 * In Django / Express: POST /api/auth/login
 */
export async function login(username, password) {
  const cleanName = (username || '').trim().toLowerCase();
  if (!cleanName || !password) {
    throw new Error('Please enter both username and password.');
  }

  const data = await requestApi('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: cleanName, password })
  });
  if (!data.user) throw new Error('Login response did not include an account.');
  cacheUser(data.user);
  localStorage.setItem(STORAGE_KEY_CURRENT_SESSION, cleanName);
  localStorage.setItem(STORAGE_KEY_AUTH_SESSION, cleanName);
  return data.user;
}

/**
 * Sign up user (MongoDB Atlas backed with localStorage cache)
 * In Django / Express: POST /api/auth/signup
 */
export async function signup(username, password, characterId = 'bit_byte') {
  const cleanName = (username || '').trim().toLowerCase();
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Username must be at least 2 characters.');
  }
  if (!password || password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }

  const data = await requestApi('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: cleanName, password, characterId })
  });
  if (!data.user) throw new Error('Signup response did not include an account.');
  cacheUser(data.user);
  localStorage.setItem(STORAGE_KEY_CURRENT_SESSION, cleanName);
  localStorage.setItem(STORAGE_KEY_AUTH_SESSION, cleanName);
  return data.user;
}

/**
 * Log out
 * In Django / Express: POST /api/auth/logout/
 */
export async function logout() {
  localStorage.removeItem(STORAGE_KEY_CURRENT_SESSION);
  localStorage.removeItem(STORAGE_KEY_AUTH_SESSION);
  return { success: true };
}

/**
 * Update active character
 */
export async function selectCharacter(username, characterId) {
  const data = await requestApi(`/api/users/${encodeURIComponent(username)}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ progress: { characterId } })
  });
  const cached = getAllUsers()[username] || {};
  cacheUser({ ...cached, username, progress: data.progress });
  return data.progress;
}

/**
 * Save user progress update
 * In Express / MongoDB: PUT /api/users/{username}/progress
 */
export async function saveUserProgress(username, progressUpdates) {
  const users = getAllUsers();
  const data = await requestApi(`/api/users/${encodeURIComponent(username)}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ progress: progressUpdates })
  });

  cacheUser({
    ...(users[username] || {}),
    username,
    progress: data.progress
  });
  return data.progress;
}

export async function saveGameState(username, gameState) {
  const data = await requestApi(`/api/users/${encodeURIComponent(username)}/game-state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(gameState)
  });

  const cached = getAllUsers()[username] || {};
  cacheUser({
    ...cached,
    username,
    progress: {
      ...(cached.progress || {}),
      activeGameState: data.activeGameState
    }
  });
  return data.activeGameState;
}

/**
 * Record a completed level with stars, score, xp, and coins
 * In Django: POST /api/levels/complete/
 */
export async function recordLevelCompletion(username, {
  worldId,
  levelId,
  stars,
  xpGained,
  coinsGained,
  stats = {}
}) {
  const users = getAllUsers();
  const data = await requestApi('/api/levels/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      worldId,
      levelId,
      stars,
      xpGained,
      coinsGained,
      stats
    })
  });

  cacheUser({
    ...(users[username] || {}),
    username,
    progress: data.progress
  });
  return {
    progress: data.progress,
    newlyAwardedBadge: data.newlyAwardedBadge,
    unlockedWorld: data.newlyUnlockedWorld
  };
}

/**
 * Quick guest play generator - automatically defaults to primary real user 'pallavi'
 */
export async function loginAsGuest(characterId = 'bit_byte') {
  const user = await login('pallavi', 'password123');
  if (characterId && user.progress?.characterId !== characterId) {
    const progress = await selectCharacter(user.username, characterId);
    return { ...user, progress };
  }
  return user;
}

export async function getLeaderboard(currentUser) {
  const data = await requestApi('/api/leaderboard');
  return (data.leaderboard || []).map((entry) => ({
    ...entry,
    username: currentUser?.username === entry.username
      ? `${entry.username} (You)`
      : entry.username,
    rawUsername: entry.username,
    badges: entry.badgesCount || 0,
    isPlayer: currentUser?.username === entry.username,
    division:
      entry.xp >= 4000 ? 'Grandmaster' :
      entry.xp >= 3000 ? 'Diamond' :
      entry.xp >= 2000 ? 'Platinum' :
      entry.xp >= 1000 ? 'Gold' : 'Silver'
  }));
}

/**
 * Purge all fake/placeholder users from local and cloud storage
 */
export async function purgeFakeUsers() {
  const users = getAllUsers();
  const cleanUsers = {};

  for (const [uname, udata] of Object.entries(users)) {
    if (uname === 'pallavi' || !uname.match(/^player_|^guest_|^test_|^fake_/i)) {
      cleanUsers[uname] = udata;
    }
  }

  await requestApi('/api/admin/purge-fake-users', { method: 'POST' });
  saveAllUsers(cleanUsers);
  return cleanUsers;
}

/**
 * Load administrator telemetry directly from MongoDB.
 */
export async function getAdminStats() {
  return requestApi('/api/admin/stats');
}

/**
 * Admin developer helper: persist unlocks in MongoDB for quick inspection.
 */
export async function adminUnlockAll(username) {
  const users = getAllUsers();
  const user = users[username];
  if (!user) throw new Error('Load this account from MongoDB before changing its progress.');

  const progress = {
    ...(user.progress || createDefaultProgress()),
    unlockedWorlds: ['loop_forest', 'stack_volcano', 'queue_river', 'tree_valley', 'graph_city', 'array_arena'],
    badges: ['loop_master', 'stack_climber', 'queue_captain', 'tree_whisperer', 'graph_navigator', 'array_gladiator', 'speed_demon'],
    xp: Math.max(users[username].progress.xp || 0, 4500),
    coins: Math.max(users[username].progress.coins || 0, 500),
    algoriaDust: Math.max(users[username].progress.algoriaDust || 0, 1500),
    hearts: 5,
    streak: Math.max(users[username].progress.streak || 1, 7)
  };

  // Pre-seed 3 stars for all levels
  const worlds = ['loop_forest', 'stack_volcano', 'queue_river', 'tree_valley', 'graph_city', 'array_arena'];
  worlds.forEach(w => {
    for (let i = 1; i <= 5; i++) {
      if (!progress.completedLevels[`${w}_${i}`]) {
      progress.completedLevels[`${w}_${i}`] = {
          stars: 3,
          firstCompleted: new Date().toISOString(),
          lastCompleted: new Date().toISOString()
        };
      }
    }
  });

  const updatedProgress = await saveUserProgress(username, progress);
  return { ...user, username, progress: updatedProgress };
}

/**
 * Admin developer helper: persist reset progress to MongoDB.
 */
export async function adminResetProgress(username) {
  const users = getAllUsers();
  const user = users[username];
  if (!user) throw new Error('Load this account from MongoDB before resetting progress.');

  const progress = createDefaultProgress(user.progress?.characterId || 'bit_byte');
  const updatedProgress = await saveUserProgress(username, progress);
  return { ...user, username, progress: updatedProgress };
}
