'use strict';

// Also inserted into the game at build time. Keep browser dependencies injectable.
function createStudentImageLoader({ images, packed, source, createImage, now = Date.now,
  setTimer = setTimeout, clearTimer = clearTimeout }) {
  const requests = new Map();
  const queue = [];
  const retryDelays = [15000, 60000];
  const noImage = Promise.resolve(false);
  const loaded = Promise.resolve(true);
  let active = 0;
  let nextRequestAt = 0;
  let queueTimer = null;

  function pump() {
    if (active >= 4 || queue.length === 0 || queueTimer !== null) return;
    const delay = nextRequestAt - now();
    if (delay > 0) {
      queueTimer = setTimer(() => {
        queueTimer = null;
        pump();
      }, delay);
      return;
    }
    const task = queue.shift();
    nextRequestAt = now() + 100;
    decode(task);
    pump();
  }

  function decode(task) {
    if (!task.inline) active++;
    const image = createImage();
    image.decoding = 'async';
    let settled = false;
    const timeout = setTimer(() => finish(false), 12000);
    function finish(ok) {
      if (settled) return;
      settled = true;
      clearTimer(timeout);
      image.onload = image.onerror = null;
      if (!ok) image.removeAttribute('src');
      if (ok) images[task.name] = image;
      task.pending = false;
      task.retryAt = ok ? Infinity : now() + (retryDelays[task.attempt - 1] ?? Infinity);
      task.resolve(ok);
      if (!task.inline) {
        active--;
        pump();
      }
    }
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.src = task.url;
  }

  return function request(name) {
    if (Object.hasOwn(images, name)) return loaded;
    if (typeof name !== 'string' || !/^[A-Za-z0-9_-]+$/.test(name)) return noImage;
    const previous = requests.get(name);
    if (previous && (previous.pending || now() < previous.retryAt)) return previous.promise;
    const embedded = Object.hasOwn(packed, name) ? packed[name] : null;
    const task = { name, url: embedded || source(name), inline: Boolean(embedded), pending: true,
      attempt: (previous?.attempt || 0) + 1 };
    task.promise = new Promise(resolve => { task.resolve = resolve; });
    requests.set(name, task);
    if (task.inline) decode(task);
    else {
      queue.push(task);
      pump();
    }
    return task.promise;
  };
}

module.exports = createStudentImageLoader;
