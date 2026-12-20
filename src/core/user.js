// Usuario local demo mientras se conecta Firebase.
export const DEMO_USER = Object.freeze({
  uid: 'demo',
  displayName: '',
  email: '',
  canChangePassword: false,
  enabledModules: ['home', 'mind', 'todo'],
  customModules: [],
});

let current = DEMO_USER;

export const getCurrentUser = () => current;
export const setCurrentUser = (user) => {
  current = user;
};
