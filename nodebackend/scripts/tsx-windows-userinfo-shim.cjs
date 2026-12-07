// Some locked-down Windows runners make os.userInfo() fail before tsx starts.
// This test-only preload supplies the username that tsx uses solely to name
// its temporary directory. It does not alter application authentication.
const os = require('node:os');
const original = os.userInfo;
os.userInfo = (...args) => {
  try { return original(...args); }
  catch (error) {
    if (error && error.code === 'ERR_SYSTEM_ERROR') {
      return { uid: -1, gid: -1, username: 'granvia-test-runner', homedir: os.tmpdir(), shell: null };
    }
    throw error;
  }
};
