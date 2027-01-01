'use strict';
// PanelDeck — Chrome Identity Helper (MIT).
// Some sites check for window.chrome.loadTimes / csi / app, which Chromium
// builds used by Electron do not always expose. This script adds only missing
// members in the main world; existing browser APIs are left untouched.
(function () {
  if (window.top !== window && !window.chrome) {
    // fallthrough: still define chrome for cross-origin frames
  }
  var chromeObject = window.chrome;
  if (chromeObject && typeof chromeObject === 'object' && chromeObject.loadTimes) {
    return;
  }
  if (!chromeObject || typeof chromeObject !== 'object') {
    chromeObject = {};
    try {
      Object.defineProperty(window, 'chrome', {
        value: chromeObject,
        configurable: true,
        writable: true,
      });
    } catch (e) {
      window.chrome = chromeObject;
    }
  }

  function bounded(fn, name) {
    var bound = Function.prototype.bind.call(fn, undefined);
    try {
      Object.defineProperty(bound, 'name', { value: name, configurable: true });
    } catch (e) {}
    return bound;
  }

  function emptyNamespace() {
    return {
      addListener: bounded(function () {}, 'addListener'),
      removeListener: bounded(function () {}, 'removeListener'),
      hasListener: bounded(function () {}, 'hasListener'),
    };
  }

  if (!chromeObject.runtime) {
    chromeObject.runtime = {
      id: undefined,
      connect: bounded(function () { return { disconnect: function () {}, postMessage: function () {}, onMessage: emptyNamespace(), onDisconnect: emptyNamespace() }; }, 'connect'),
      sendMessage: bounded(function () {}, 'sendMessage'),
      getURL: bounded(function (path) { return String(path || ''); }, 'getURL'),
      getManifest: bounded(function () { return {}; }, 'getManifest'),
      onMessage: emptyNamespace(),
      onConnect: emptyNamespace(),
    };
  }

  if (!chromeObject.csi) {
    chromeObject.csi = bounded(function () {
      var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      var now = Date.now();
      return {
        startEpoch: nav && nav.startTime ? Math.round(Date.now() - (performance.now() - nav.startTime)) : now,
        onloadT: nav && nav.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) : 0,
        pageT: performance.now ? performance.now() : 0,
        tran: 15,
      };
    }, 'csi');
  }

  if (!chromeObject.loadTimes) {
    chromeObject.loadTimes = bounded(function () {
      var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      var protocol = (nav && nav.nextHopProtocol) || 'http/1.1';
      var nowSeconds = (Date.now() - performance.timeOrigin) / 1000;
      return {
        requestTime: nav && nav.requestStart ? nav.requestStart / 1000 : 0,
        startLoadTime: nav ? nav.startTime / 1000 : 0,
        commitLoadTime: nav && nav.responseStart ? nav.responseStart / 1000 : 0,
        finishDocumentLoadTime: nav && nav.domContentLoadedEventEnd ? nav.domContentLoadedEventEnd / 1000 : nowSeconds,
        finishLoadTime: nav && nav.loadEventEnd ? nav.loadEventEnd / 1000 : nowSeconds,
        firstPaintTime: 0,
        firstPaintAfterLoadTime: 0,
        navigationType: nav && nav.type === 'reload' ? 'Reload' : 'Other',
        wasFetchedViaSpdy: protocol === 'h2' || protocol === 'h3' || protocol === 'quic',
        wasNpnNegotiated: protocol === 'h2' || protocol === 'h3' || protocol === 'quic',
        npnNegotiatedProtocol: protocol,
        wasAlternateProtocolAvailable: false,
        connectionInfo: protocol,
      };
    }, 'loadTimes');
  }
})();
