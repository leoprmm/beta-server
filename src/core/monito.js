// Servicio ligero del monito: sirve frases por contexto sin repetir la anterior.
import dialogues from '../content/monito/dialogues.json';

const last = {};

function pick(key) {
  const arr = dialogues[key];
  if (!arr?.length) return '';
  let i;
  do {
    i = Math.floor(Math.random() * arr.length);
  } while (arr.length > 1 && arr[i] === last[key]);
  last[key] = arr[i];
  return arr[i];
}

export const monito = {
  // key: greetingMorning | greetingAfternoon | greetingNight | todoComplete | noPending | streak | idle
  say(key, vars = {}) {
    return pick(key).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  },

  greeting(date = new Date()) {
    const h = date.getHours();
    return this.say(h < 12 ? 'greetingMorning' : h < 19 ? 'greetingAfternoon' : 'greetingNight');
  },
};
