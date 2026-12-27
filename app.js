const store = require('./utils/store');

App({
  onLaunch() {
    store.ensureSeeded();
  },
  globalData: {},
});
