// Usuario local demo mientras se conecta Firebase.
export const DEMO_USER = Object.freeze({
  uid: 'demo',
  displayName: 'Demo',
  enabledModules: ['home', 'today', 'task', 'store'],
  customModules: [],
});

let current = DEMO_USER;

export const getCurrentUser = () => current;
export const setCurrentUser = (user) => {
  current = user;
};
