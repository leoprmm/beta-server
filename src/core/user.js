// Usuario local demo mientras se conecta Firebase.
export const DEMO_USER = Object.freeze({
  uid: 'demo',
  username: 'demo',
  usernameLower: 'demo',
  displayName: 'demo',
  email: '',
  role: 'user',
  isAdmin: false,
  allowedPacks: [],
  equippedPet: 'default',
  streakCurrent: 1,
  streakBest: 1,
  lastActiveDate: null,
  lastSeenAt: 0,
  canChangePassword: false,
  enabledModules: ['home', 'mind', 'todo'],
  customModules: [],
});

let current = DEMO_USER;

export const getCurrentUser = () => current;
export const setCurrentUser = (user) => {
  current = user;
};
