/* Lets the site be added to a phone's home screen and read with no signal.
   Nothing here tracks anyone or contacts any other company. */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').then(function () {
      var installed = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
      if (!installed) return;
      navigator.serviceWorker.ready.then(function (reg) {
        if (reg.active) reg.active.postMessage('save-all');
      });
    }).catch(function () {});
  });
}
